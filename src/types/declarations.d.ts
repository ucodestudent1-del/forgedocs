declare module "js-yaml" {
  export function load(input: string, options?: any): any
  export function dump(input: any, options?: any): string
}

declare module "xml2js" {
  export function parseStringPromise(input: string, options?: any): Promise<any>
  export class Builder {
    buildObject(obj: any): string
  }
}
