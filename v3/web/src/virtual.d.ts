declare module "virtual:blikka-assets" {
  export const assets: {
    readonly isDev: boolean;
    readonly scripts: ReadonlyArray<string>;
    readonly styles: ReadonlyArray<string>;
  };
}
