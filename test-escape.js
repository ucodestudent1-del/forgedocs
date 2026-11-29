const escapeHtml = (text) => text
  .replace(/&/g, '&')
  .replace(/</g, '<')
  .replace(/>/g, '>')
  .replace(/\"/g, '"')
  .replace(/'/g, '&#039;');

console.log('Result:', JSON.stringify(escapeHtml('<script>alert(1)</script>'));
