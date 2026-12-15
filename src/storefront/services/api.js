import { ApiClient } from './api-client.js';

const API_URL =
  import.meta.env?.PUBLIC_API_URL ??
  (typeof process !== 'undefined' ? process.env?.PUBLIC_API_URL : undefined) ??
  '';

/** Shared client pointed at the menu / storefront GAS API. */
export const api = new ApiClient(API_URL);
