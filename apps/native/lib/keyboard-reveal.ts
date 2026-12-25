/**
 * Where a settings page scrolls so the section being typed in ends above the keyboard.
 * The focused field wins over the section's end, and the page never rests half docked.
 */
export function getKeyboardRevealOffset({
  scrollY,
  keyboardTop,
  sectionBottom,
  fieldTop,
  dockedHeight,
  dockDistance,
}: {
  scrollY: number;
  keyboardTop: number;
  sectionBottom: number;
  fieldTop: number;
  dockedHeight: number;
  dockDistance: number;
}) {
  const offset = Math.min(Math.max(scrollY, sectionBottom - keyboardTop), fieldTop - dockedHeight);
  return offset <= 0 ? 0 : Math.max(offset, dockDistance);
}
