// Touch and pen only: pick one of your cards up off its tile, carry it under the finger and drop it on a square
// to move. The legal squares light up while it travels. A finger that barely moved counts as a tap, which is the
// same as the desktop click. The mouse is left completely alone, so desktop play stays tap-to-select.
import { useRef, useState, type PointerEvent as RPointerEvent, type RefObject } from "react";
import { boxOf, ghost } from "./fx.ts";

export interface DragHandlers {
  onPointerDown: (ev: RPointerEvent<HTMLElement>) => void;
  onPointerMove: (ev: RPointerEvent<HTMLElement>) => void;
  onPointerUp: (ev: RPointerEvent<HTMLElement>) => void;
  onPointerCancel: (ev: RPointerEvent<HTMLElement>) => void;
}

/** How far a finger travels before it is a drag rather than a tap. */
const SLOP = 10;

interface Carry {
  from: number;
  box: { x: number; y: number; w: number; h: number };
  tile: HTMLElement;
  g: HTMLElement | null;
  x0: number;
  y0: number;
  dx: number;
  dy: number;
  moved: boolean;
  over: number; // tile wearing the "drop here" highlight, -1 for none
}

export function useCardDrag(o: {
  board: RefObject<HTMLElement | null>;
  /** Tile number of the board's first child, when the board only shows part of the field (the deploy rows start at 32). */
  offset?: number;
  /** Whether the card on this tile may be picked up right now. */
  can: (from: number) => boolean;
  /** The face to carry, or null when there is nothing to carry. */
  image: (from: number) => string | null;
  /** Whether dropping on `to` counts. Must not move anything. */
  accept: (from: number, to: number) => boolean;
  onDrop: (from: number, to: number) => void;
  onReject: (from: number, to: number) => void;
  onTap: (from: number) => void;
  /** Called with the tile being carried, and with null when it is put down. */
  onChange?: (from: number | null) => void;
}): { handlers: DragHandlers; dragging: number | null; swallowed: () => boolean } {
  const drag = useRef<Carry | null>(null);
  const lastTouch = useRef(0);
  const [dragging, setDragging] = useState<number | null>(null);
  const callbacks = useRef(o);
  callbacks.current = o;

  const boardEl = () => callbacks.current.board.current;
  const offset = () => callbacks.current.offset ?? 0;
  /** The element of a tile by tile number, or null. */
  const tileEl = (at: number): HTMLElement | null => {
    const el = boardEl()?.children[at - offset()];
    return el ? (el as HTMLElement) : null;
  };
  /** The tile number under a point on the screen, -1 when it is off the board. */
  const tileAt = (x: number, y: number): number => {
    const board = boardEl();
    const el = document.elementFromPoint(x, y)?.closest("#board .c");
    if (!el || !board || el.parentElement !== board) return -1;
    return Array.prototype.indexOf.call(board.children, el) + offset();
  };
  const clearOver = (d: Carry) => {
    if (d.over >= 0) tileEl(d.over)?.classList.remove("over");
    d.over = -1;
  };
  const putDown = (remove: HTMLElement | null) => {
    drag.current = null;
    setDragging(null);
    callbacks.current.onChange?.(null);
    if (remove) remove.remove();
  };

  /** The browser still fires a click after a finger lifts. One tap must do one thing, so that click is swallowed. */
  const swallowed = () => performance.now() - lastTouch.current < 500;

  const handlers: DragHandlers = {
    onPointerDown(ev) {
      if (ev.pointerType === "mouse" || drag.current) return;
      const el = (ev.target as HTMLElement).closest?.("#board .c");
      const board = boardEl();
      if (!el || !board || el.parentElement !== board) return;
      const from = Array.prototype.indexOf.call(board.children, el) + offset();
      if (!callbacks.current.can(from)) return;
      const image = callbacks.current.image(from);
      const box = boxOf(el);
      if (!image || !box) return;
      drag.current = { from, box, tile: el as HTMLElement, g: null, x0: ev.clientX, y0: ev.clientY, dx: 0, dy: 0, moved: false, over: -1 };
      try { ev.currentTarget.setPointerCapture(ev.pointerId); } catch { /* capture is optional */ }
    },
    onPointerMove(ev) {
      const d = drag.current;
      if (!d) return;
      const dx = ev.clientX - d.x0, dy = ev.clientY - d.y0;
      if (!d.moved) {
        if (Math.hypot(dx, dy) < SLOP) return;
        const image = callbacks.current.image(d.from);
        if (!image) return;
        d.moved = true;
        d.g = ghost(d.box, image);
        d.g.classList.add("fx-drag");
        d.tile.classList.add("dragging");
        setDragging(d.from);
        callbacks.current.onChange?.(d.from);
      }
      d.dx = dx;
      d.dy = dy;
      d.g!.style.left = `${d.box.x + dx}px`;
      d.g!.style.top = `${d.box.y + dy}px`;
      const under = tileAt(ev.clientX, ev.clientY);
      if (under !== d.over) {
        clearOver(d);
        if (under >= 0 && under !== d.from && callbacks.current.accept(d.from, under)) {
          tileEl(under)?.classList.add("over");
          d.over = under;
        }
      }
    },
    onPointerUp(ev) {
      if (ev.pointerType === "mouse") return;
      lastTouch.current = performance.now();
      const d = drag.current;
      if (!d) return;
      try { ev.currentTarget.releasePointerCapture(ev.pointerId); } catch { /* not captured */ }
      d.tile.classList.remove("dragging");
      clearOver(d);
      if (!d.moved) {
        putDown(null);
        callbacks.current.onTap(d.from);
        return;
      }
      const to = tileAt(ev.clientX, ev.clientY);
      if (to >= 0 && to !== d.from && callbacks.current.accept(d.from, to)) {
        putDown(d.g);
        callbacks.current.onDrop(d.from, to);
        return;
      }
      // not a legal square: the card springs back to its tile
      const g = d.g!;
      g.style.left = `${d.box.x}px`;
      g.style.top = `${d.box.y}px`;
      const back = g.animate(
        [
          { transform: `translate(${d.dx}px, ${d.dy}px) scale(1.14) rotate(-3deg)`, offset: 0 },
          { transform: "translate(0, 0) scale(1) rotate(0deg)", offset: 1 },
        ],
        { duration: 180, easing: "cubic-bezier(.3,.7,.3,1)" },
      );
      putDown(null);
      void back.finished.then(() => g.remove()).catch(() => g.remove());
      if (to >= 0 && to !== d.from) callbacks.current.onReject(d.from, to);
    },
    onPointerCancel(ev) {
      if (ev.pointerType === "mouse") return;
      lastTouch.current = performance.now();
      const d = drag.current;
      if (!d) return;
      d.tile.classList.remove("dragging");
      clearOver(d);
      putDown(d.g);
    },
  };
  return { handlers, dragging, swallowed };
}
