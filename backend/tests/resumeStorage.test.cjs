const assert = require('node:assert/strict')
const test = require('node:test')

process.env.NODE_ENV = 'test'
process.env.SUPABASE_URL = 'https://storage-test.supabase.co/rest/v1'
process.env.SUPABASE_ANON_KEY = 'test-anon-key'

const { ApiError } = require('../dist/utils/ApiError')
const { createResumeStorage, isValidResumeUploadPath } = require('../dist/services/resumeStorage.service')

const userId = 'c0a80101-0000-4000-8000-000000000001'
const objectId = 'bb7b26af-05ad-4371-ae8a-bcad3183fb0a'
const validPath = `${userId}/${objectId}.pdf`

test('resume storage accepts generated owner-scoped paths and uses the installed Storage API URL', async (t) => {
  const originalFetch = global.fetch
  let request
  global.fetch = async (url, init) => {
    request = { url: String(url), init }
    return new Response(JSON.stringify({ Key: `resumes/${validPath}`, Id: objectId }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }
  t.after(() => { global.fetch = originalFetch })

  assert.equal(isValidResumeUploadPath(validPath), true)
  const storage = createResumeStorage('test-user-access-token')
  await storage.upload(validPath, Buffer.from('%PDF-1.7'), 'application/pdf')

  assert.equal(
    request.url,
    `https://storage-test.supabase.co/storage/v1/object/resumes/${validPath}`,
  )
  assert.equal(new Headers(request.init.headers).get('authorization'), 'Bearer test-user-access-token')
  assert.equal(new Headers(request.init.headers).get('content-type'), 'application/pdf')
})

test('resume storage rejects malformed object paths before making an API request', async (t) => {
  const originalFetch = global.fetch
  let requestCount = 0
  global.fetch = async () => {
    requestCount += 1
    return new Response('{}', { status: 200 })
  }
  t.after(() => { global.fetch = originalFetch })

  const invalidPaths = [
    `/${validPath}`,
    `${userId}//${objectId}.pdf`,
    `${userId}/../${objectId}.pdf`,
    `undefined/${objectId}.pdf`,
    `${userId}/${objectId}.pdf/`,
    `${userId}/resume?.pdf`,
  ]
  const storage = createResumeStorage('test-user-access-token')

  for (const path of invalidPaths) {
    assert.equal(isValidResumeUploadPath(path), false)
    await assert.rejects(
      storage.upload(path, Buffer.from('%PDF-1.7'), 'application/pdf'),
      (error) => error instanceof ApiError && error.statusCode === 400,
    )
  }

  assert.equal(requestCount, 0)
})

test('resume storage logs safe upload diagnostics without the path, token, or file contents', async (t) => {
  const originalFetch = global.fetch
  const originalConsoleError = console.error
  let diagnostics
  global.fetch = async () => new Response(JSON.stringify({
    message: 'Invalid path specified in request URL',
    code: 'PGRST125',
  }), {
    status: 404,
    headers: { 'Content-Type': 'application/json' },
  })
  console.error = (...args) => { diagnostics = args }
  t.after(() => {
    global.fetch = originalFetch
    console.error = originalConsoleError
  })

  const accessToken = 'test-user-access-token'
  const fileContent = 'PRIVATE RESUME CONTENT'
  const storage = createResumeStorage(accessToken)
  await assert.rejects(
    storage.upload(validPath, Buffer.from(fileContent), 'application/pdf'),
    (error) => error instanceof ApiError && error.statusCode === 502,
  )

  assert.equal(diagnostics[0], '[resume-storage] upload failed')
  assert.equal(diagnostics[1].operation, 'upload')
  assert.equal(diagnostics[1].bucket, 'resumes')
  assert.equal(diagnostics[1].supabaseUrlHasPathPrefix, true)
  assert.equal(diagnostics[1].pathSegmentCount, 2)
  assert.equal(diagnostics[1].pathHasUnsafeCharacters, false)
  assert.equal(diagnostics[1].errorCode, 'PGRST125')
  const serializedDiagnostics = JSON.stringify(diagnostics)
  assert.equal(serializedDiagnostics.includes(accessToken), false)
  assert.equal(serializedDiagnostics.includes(fileContent), false)
  assert.equal(serializedDiagnostics.includes(userId), false)
  assert.equal(serializedDiagnostics.includes(objectId), false)
})
