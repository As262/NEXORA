import { PDFDocument } from 'pdf-lib'
import { pdflibAddPlaceholder } from '@signpdf/placeholder-pdf-lib'
import { SignPdf } from '@signpdf/signpdf'
import { P12Signer } from '@signpdf/signer-p12'
import forge from 'node-forge'

// A certificate is supplied by the operator. Never mint a production identity,
// imply CA trust, or silently fall back to unsigned output after a signing error.
export async function signPrescriptionPdf(buffer, env = process.env) {
  if (!env.PDF_SIGNING_P12_BASE64) return { buffer, signed: false }
  try {
    if (typeof env.PDF_SIGNING_P12_BASE64 !== 'string' || env.PDF_SIGNING_P12_BASE64.length > 1500000 || !/^[A-Za-z0-9+/=\s]+$/.test(env.PDF_SIGNING_P12_BASE64)) throw new Error('Invalid certificate encoding.')
    const bytes = Buffer.from(env.PDF_SIGNING_P12_BASE64, 'base64')
    const passphrase = env.PDF_SIGNING_P12_PASSWORD || ''
    const bundle = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(bytes.toString('binary')), false, passphrase)
    const key = bundle.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag]?.[0]?.key
    const certificate = bundle.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag]?.map(b => b.cert).find(cert => key && key.n?.compareTo(cert.publicKey.n) === 0 && key.e?.compareTo(cert.publicKey.e) === 0)
    const now = new Date()
    if (!certificate || certificate.validity.notBefore > now || certificate.validity.notAfter <= now) throw new Error('A current signing certificate and matching RSA private key are required.')
    const usage = certificate.getExtension('keyUsage')
    if (usage && !usage.digitalSignature && !usage.nonRepudiation) throw new Error('The certificate cannot sign documents.')
    const pdfDoc = await PDFDocument.load(buffer)
    pdflibAddPlaceholder({ pdfDoc, reason: 'NEXORA prescription document integrity', contactInfo: '', name: 'NEXORA configured certificate', location: '', signatureLength: 32768 })
    const placeholder = Buffer.from(await pdfDoc.save({ useObjectStreams: false }))
    const signed = await new SignPdf().sign(placeholder, new P12Signer(bytes, { passphrase }))
    return { buffer: signed, signed: true }
  } catch (cause) {
    throw Object.assign(new Error('The configured PDF certificate could not sign this prescription. Contact the administrator.', { cause }), { status: 503 })
  }
}
