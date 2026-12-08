import asyncio
import math
import os
import sys

import cpuinfo
import pytest

from app.core.config import EMBEDDING_DIMENSIONS, Settings
from app.services.local_embedding_provider import LocalEmbeddingProvider, get_local_model


pytestmark = pytest.mark.skipif(
    os.environ.get("CAREERPILOT_RUN_ONNX_SMOKE") != "1",
    reason="Set CAREERPILOT_RUN_ONNX_SMOKE=1 to download and validate the ONNX model",
)


def peak_rss_mib() -> float:
    if sys.platform == "win32":
        import ctypes

        class ProcessMemoryCounters(ctypes.Structure):
            _fields_ = [
                ("cb", ctypes.c_ulong),
                ("PageFaultCount", ctypes.c_ulong),
                ("PeakWorkingSetSize", ctypes.c_size_t),
                ("WorkingSetSize", ctypes.c_size_t),
                ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                ("PagefileUsage", ctypes.c_size_t),
                ("PeakPagefileUsage", ctypes.c_size_t),
            ]

        counters = ProcessMemoryCounters()
        counters.cb = ctypes.sizeof(counters)
        kernel32 = ctypes.WinDLL("Kernel32.dll")
        kernel32.GetCurrentProcess.restype = ctypes.c_void_p
        process = kernel32.GetCurrentProcess()
        psapi = ctypes.WinDLL("Psapi.dll")
        get_process_memory_info = psapi.GetProcessMemoryInfo
        get_process_memory_info.argtypes = [
            ctypes.c_void_p,
            ctypes.POINTER(ProcessMemoryCounters),
            ctypes.c_ulong,
        ]
        get_process_memory_info.restype = ctypes.c_bool
        if not get_process_memory_info(process, ctypes.byref(counters), counters.cb):
            raise ctypes.WinError()
        return counters.PeakWorkingSetSize / (1024 * 1024)

    import resource

    peak_rss_kib = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return peak_rss_kib / 1024


def test_pinned_onnx_model_download_and_cpu_embedding(tmp_path):
    cpu_flags = set(cpuinfo.get_cpu_info().get("flags", []))
    assert "avx2" in cpu_flags, "The pinned quantized model requires an AVX2-capable CPU"

    settings = Settings(_env_file=None, local_embedding_cache_dir=tmp_path)
    model = get_local_model(tmp_path)
    vectors = asyncio.run(
        LocalEmbeddingProvider(settings).embed_texts(
            ["Linux CPU embedding smoke test", "CareerPilot model validation"]
        )
    )

    assert model.session.get_providers() == ["CPUExecutionProvider"]
    assert len(vectors) == 2
    for vector in vectors:
        assert len(vector) == EMBEDDING_DIMENSIONS
        assert all(math.isfinite(value) for value in vector)
        assert math.isclose(
            math.sqrt(sum(value * value for value in vector)),
            1.0,
            rel_tol=0.0,
            abs_tol=1e-4,
        )

    peak_memory_mib = peak_rss_mib()
    print(f"ONNX smoke peak RSS: {peak_memory_mib:.1f} MiB")
    assert peak_memory_mib < 2048, "ONNX model smoke exceeded the 2 GiB memory budget"
