const text = '<script>alert(1)</script>';

console.log('Test 1 - replace < :', text.replace(/</g, '<'));
console.log('Test 2 - replace > :', text.replace(/>/g, '>'));
console.log('Test 3 - replace both:', text.replace(/</g, '<').replace(/>/g, '>'));
console.log('Test 4 - full chain:', text
  .replace(/&/g, '&')
  .replace(/</g, '<')
  .replace(/>/g, '>')
  .replace(/"/g, '"')
  .replace(/'/g, '&#039;'));