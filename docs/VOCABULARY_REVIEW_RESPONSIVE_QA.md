# Vocabulary Review Responsive QA

## Layout contract

- Desktop: learning card plus session-awareness rail at `lg` widths.
- Tablet: single-column learning flow with full-width actions.
- Mobile portrait/landscape: compact header, 44px-plus controls, no horizontal overflow, and content-first card order.
- Persian mode sets page direction to RTL while English words and recognition text remain LTR/auto-direction.
- Examples remain behind the shared expandable examples control.

## Manual checks

- Resize through 390×844, 768×1024, and 1280×900.
- Tab through the header, answer field, audio, microphone, retry, and navigation controls.
- Confirm the keyboard does not cover the primary action on mobile.
- Confirm a no-answer state never renders “You said: (nothing)”.
