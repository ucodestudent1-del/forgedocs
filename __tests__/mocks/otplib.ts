// Mock for otplib to avoid ESM module parsing issues in Jest
export const generateSecret = () => "JBSWY3DPEHPK3PXP"
export const generateURI = () => "otpauth://totp/ForgeDocs:test@example.com?secret=JBSWY3DPEHPK3PXP&issuer=ForgeDocs"
export const verifySync = () => ({ valid: true })
