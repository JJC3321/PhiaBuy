/// <reference types="svelte" />
/// <reference types="vite/client" />

// Support for ?raw imports (MD files as strings)
declare module '*.md?raw' {
  const content: string;
  export default content;
}
