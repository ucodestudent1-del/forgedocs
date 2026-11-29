const fs = require('fs');

const content = "const text = '<script>alert(1)</script>';\\n\\n" +
"console.log('Test 1 - replace < :', text.replace(/</g, '<'));\\n" +
"console.log('Test 2 - replace > :', text.replace(/>/g, '>'));\\n" +
"console.log('Test 3 - replace both:', text.replace(/</g, '<').replace(/>/g, '>'));\\n" +
"console.log('Test 4 - full chain:', text\\n" +
"  .replace(/&/g, '&')\\n" +
"  .replace(/</g, '<')\\n" +
"  .replace(/>/g, '>')\\n" +
"  .replace(/\\\"/g, '"')\\n" +
"  .replace(/'/g, '&#039;'));\\n";

fs.writeFileSync('test-replace4.js', content);
console.log('File written successfully');