const text = '<script>alert(1)</script>';
const result = text
  .replace(/&/g, '&')
  .replace(/</g, '<')
  .replace(/>/g, '>')
  .replace(/"/g, '"')
  .replace(/'/g, '&#039;');
console.log('Result:', result);
console.log('Expected:', '<script>alert(1)</script>');