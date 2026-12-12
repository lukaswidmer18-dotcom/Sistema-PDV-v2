/** Lê o corpo como objeto JSON. Corpo ausente, inválido, `null`, lista ou texto solto viram `null`: o chamador responde 400. */
export async function readJsonObject<T extends object = Record<string, unknown>>(request: { json(): Promise<unknown> }): Promise<T | null> {
  try {
    const value = await request.json();
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value as T : null;
  } catch {
    return null;
  }
}
