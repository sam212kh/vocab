# Global Word Lookup Mobile QA

## Implemented mobile protections

- Document-level `touchend` handles native text selection after a long press.
- Editable controls and answer fields are ignored.
- The popover uses `100dvh`, internal scrolling, overscroll containment, and `visualViewport` dimensions.
- Placement flips above the selection when the lower viewport does not have room.
- Save, audio, and close controls retain the existing 44px touch target conventions.
- Escape, outside pointer down, scroll, resize, and viewport changes close predictably.

## Verification status

Automated unit tests and production build pass. A real-device/Safari selection-menu pass still needs to be run before release; browser selection UI is intentionally not suppressed because doing so would break copy behavior.
