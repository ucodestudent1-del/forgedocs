const fs = require('fs');

const content = "import type { TemplateData } from './types';\n\n" +
"export interface CompiledPattern {\n" +
"  regex: RegExp\n" +
"  key: string\n" +
"  value: string\n" +
"}\n\n" +
"export class PlaceholderProcessor {\n" +
"  private compiledPatterns: CompiledPattern[] = []\n\n" +
"  compile(data: TemplateData): CompiledPattern[] {\n" +
"    this.compiledPatterns = Object.entries(data).map(([key, value]) => {\n" +
"      const escapedKey = key.replace(/[.*+?^${}()|[\\\\\\]]/g, '\\\\$&')\n" +
"      return {\n" +
"        regex: new RegExp(`\\\\[${escapedKey}\\\\]`, 'g'),\n" +
"        key,\n" +
"        value: this.escapeHtml(String(value)),\n" +
"      }\n" +
"    })\n" +
"    return this.compiledPatterns\n" +
"  }\n\n" +
"  replace(text: string): string {\n" +
"    let result = text\n" +
"    for (const { regex, value } of this.compiledPatterns) {\n" +
"      result = result.replace(regex, value)\n" +
"    }\n" +
"    return result\n" +
"  }\n\n" +
"  private escapeHtml(text: string): string {\n" +
"    return text\n" +
"      .replace(/&/g, '&')\n" +
"      .replace(/</g, '<')\n" +
"      .replace(/>/g, '>')\n" +
"      .replace(/\\\"/g, '\"')\n" +
"      .replace(/'/g, '&#039;')\n" +
"  }\n" +
"}\n";

fs.writeFileSync('src/lib/document-generator/placeholder-processor.ts', content);
console.log('File written successfully');