declare module "virtual:blikka-assets" {
  export const assets: {
    readonly isDev: boolean;
    readonly scripts: ReadonlyArray<string>;
    readonly styles: ReadonlyArray<string>;
    readonly routeChunks: Readonly<Record<string, ReadonlyArray<string>>>;
    readonly routeStyles: Readonly<Record<string, ReadonlyArray<string>>>;
  };
}
