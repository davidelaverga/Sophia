// The Media placeholder's words. This slice fetches no image and builds no URL: the checked-image path is a later goal,
// so a Media shows a frame with its alternative text and says it is simulated. Pure.
export const MEDIA_NOTE = 'simulated · no image is loaded yet'

/** The frame's accessible name: what the picture would show. */
export const frameName = (alt: string): string => `Picture: ${alt}`
