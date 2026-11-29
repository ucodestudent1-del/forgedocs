const escapeHtml = (text) => text
  .replace(/&/g, '&')
  .replace(/</g, '<')
  .replace(/>/g, '>')
  .replace(/"/g, '"')
  .replace(/'/g, '&#039;');

console.log('Input:', '<script>alert(1)</script>');
console.log('Output:', escapeHtml('<script>alert(1)</script>'));
console.log('Contains <script>:', escapeHtml('<script>alert(1)</script>').includes('<script>'));
console.log('Contains <script>:', escapeHtml('<script>alert(1)</script>').includes('<script>'));