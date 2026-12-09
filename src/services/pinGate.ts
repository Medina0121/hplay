// Puerta con PIN: acción pendiente tras acertar el PIN.
//
// El PIN no puede viajar como parámetro de navegación: React
// Navigation no serializa funciones y soltaría un aviso. Así que
// la acción pendiente (reproducir, cambiar de perfil) vive aquí,
// en memoria, y la pantalla Pin la toma y la ejecuta al acertar.
// Si se sale de la pantalla sin acertar, la acción se descarta
// (la pantalla Pin la limpia al desmontarse).

export type PendingPinAction = () => void;

let pending: PendingPinAction | null = null;

export const setPendingPinAction = (action: PendingPinAction): void => {
  pending = action;
};

// Toma la acción pendiente (la consume: solo se ejecuta una vez).
export const takePendingPinAction = (): PendingPinAction | null => {
  const action = pending;
  pending = null;
  return action;
};

export const clearPendingPinAction = (): void => {
  pending = null;
};

// Géneros TMDB familiares: 16 animación, 10751 familia. Una ficha
// es familiar si tiene al menos uno de los dos.
export const FAMILY_GENRE_IDS = [16, 10751];

export const isFamilyGenreList = (genreIds: number[] | undefined | null): boolean =>
  (genreIds || []).some((g) => FAMILY_GENRE_IDS.includes(g));

// ¿Reproducir esta ficha exige PIN? Solo si el perfil activo es
// de niño y la ficha NO es familiar.
export const needsPinToPlay = (isKid: boolean, genreIds: number[] | undefined | null): boolean =>
  isKid && !isFamilyGenreList(genreIds);

// ¿Cambiar a este perfil exige PIN? Solo de niño a adulto.
export const needsPinToSwitchProfile = (currentIsKid: boolean, targetIsKid: boolean): boolean =>
  currentIsKid && !targetIsKid;
