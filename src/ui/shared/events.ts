/** Evento na `window` depois de um projeto ser importado/atualizado por ficheiro, link ou QR (`detail.id`). */
export const PROJECT_IMPORTED = 'slc:project-imported';

export type ProjectImportedDetail = { id: string };

export function emitProjectImported(id: string): void {
  window.dispatchEvent(new CustomEvent<ProjectImportedDetail>(PROJECT_IMPORTED, { detail: { id } }));
}
