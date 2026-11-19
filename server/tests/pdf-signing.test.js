import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, verify } from 'node:crypto'
import PDFDocument from 'pdfkit'
import forge from 'node-forge'
import { signPrescriptionPdf } from '../pdf-signing.js'

async function samplePdf() {
  const pdf = new PDFDocument(), parts = []
  const result = new Promise((resolve, reject) => { pdf.on('data', part => parts.push(part)); pdf.on('error', reject); pdf.on('end', () => resolve(Buffer.concat(parts))) })
  pdf.text('Isolated prescription signing test. Not a clinical certificate.'); pdf.end()
  return result
}
function testCertificate(expired = false) {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } })
  const privateKey = forge.pki.privateKeyFromPem(pair.privateKey), certificate = forge.pki.createCertificate()
  certificate.publicKey = forge.pki.publicKeyFromPem(pair.publicKey)
  certificate.serialNumber = '01'
  certificate.validity.notBefore = new Date(Date.now() - 86400000)
  certificate.validity.notAfter = new Date(Date.now() + 86400000)
  if (expired) { certificate.validity.notBefore = new Date('2020-01-01'); certificate.validity.notAfter = new Date('2021-01-01') }
  const identity = [{ name: 'commonName', value: 'NEXORA ISOLATED SELF-SIGNED TEST ONLY' }]
  certificate.setSubject(identity); certificate.setIssuer(identity)
  certificate.setExtensions([{ name: 'keyUsage', digitalSignature: true }])
  certificate.sign(privateKey, forge.md.sha256.create())
  const p12 = forge.pkcs12.toPkcs12Asn1(privateKey, [certificate], 'isolated-test-password', { algorithm: '3des' })
  return { PDF_SIGNING_P12_BASE64: Buffer.from(forge.asn1.toDer(p12).getBytes(), 'binary').toString('base64'), PDF_SIGNING_P12_PASSWORD: 'isolated-test-password' }
}
// Independent verification uses Node's crypto engine rather than the signer:
// check covered PDF bytes against the signed messageDigest and verify RSA attrs.
function verifyDetachedPdf(pdf) {
  const match = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/.exec(pdf.toString('latin1'))
  if (!match) return false
  const [start, firstLength, secondStart, secondLength] = match.slice(1).map(Number)
  if (start !== 0 || secondStart + secondLength !== pdf.length) return false
  const signedBytes = Buffer.concat([pdf.subarray(start, firstLength), pdf.subarray(secondStart, secondStart + secondLength)])
  const contents = Buffer.from(pdf.subarray(firstLength + 1, secondStart - 1).toString('ascii'), 'hex')
  const longLength = contents[1] & 0x80, count = contents[1] & 0x7f
  const size = longLength ? 2 + count + contents.readUIntBE(2, count) : 2 + contents[1]
  const message = forge.pkcs7.messageFromAsn1(forge.asn1.fromDer(contents.subarray(0, size).toString('binary')))
  const attributes = message.rawCapture.authenticatedAttributes
  const digestAttribute = attributes.find(attribute => forge.asn1.derToOid(attribute.value[0].value) === forge.pki.oids.messageDigest)
  const digest = Buffer.from(digestAttribute.value[1].value[0].value, 'binary')
  if (!digest.equals(createHash('sha256').update(signedBytes).digest())) return false
  const signedAttributes = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SET, true, attributes)
  return verify('sha256', Buffer.from(forge.asn1.toDer(signedAttributes).getBytes(), 'binary'), forge.pki.certificateToPem(message.certificates[0]), Buffer.from(message.rawCapture.signature, 'binary'))
}

test('optional PKCS12 signing produces independently verifiable detached signature and rejects tampering', async () => {
  const signed = await signPrescriptionPdf(await samplePdf(), testCertificate())
  assert.equal(signed.signed, true)
  assert.equal(verifyDetachedPdf(signed.buffer), true)
  const altered = Buffer.from(signed.buffer); altered[20] ^= 1
  assert.equal(verifyDetachedPdf(altered), false)
  assert.equal(verifyDetachedPdf(Buffer.concat([signed.buffer, Buffer.from('changed')])), false)
})
test('missing certificate stays explicitly unsigned; invalid or expired configured certificates fail closed', async () => {
  const pdf = await samplePdf()
  const unsigned = await signPrescriptionPdf(pdf, {})
  assert.equal(unsigned.signed, false); assert.equal(unsigned.buffer, pdf)
  await assert.rejects(signPrescriptionPdf(pdf, { PDF_SIGNING_P12_BASE64: 'broken' }), error => error.status === 503)
  await assert.rejects(signPrescriptionPdf(pdf, testCertificate(true)), error => error.status === 503)
})
