declare module "qrcode-terminal" {
  type Options = { small?: boolean; ecl?: string };
  export function generate(str: string, opts?: Options): void;
  export default { generate };
}
