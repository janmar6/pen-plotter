export const DIALOG_OVERLAY_CLASS = 'text-dialog-overlay'

/** Whether a dialog covers the page, so keys must not change the drawing behind it. */
export const isDialogOpen = () => document.querySelector(`.${DIALOG_OVERLAY_CLASS}`) !== null
