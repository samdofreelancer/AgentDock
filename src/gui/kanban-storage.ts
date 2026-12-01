import { createEffect } from "solid-js"
import type { Context } from "@opencode/plugin/gui"
import { BoardSchema, initialBoard, normalizeOpenColumn } from "./kanban-model.ts"

export function globalBoard(ctx: Pick<Context, "storage">) {
  const board = ctx.storage.store("kanban-v2", {
    schema: BoardSchema, initial: initialBoard(),
    scope: "global",
    from: "plugin.opencode-desktop-showcase.kanban-v2",
  })
  createEffect(() => {
    if (!board.ready() || !board.value) return
    const normalized = normalizeOpenColumn(board.value)
    if (normalized !== board.value) board.update((draft) => {
      draft.columns = [...normalized.columns]
      draft.cards = normalized.cards.map((card) => ({
        ...card,
        sessions: card.sessions ? [...card.sessions] : undefined,
        links: card.links?.map((link) => ({ ...link })),
      }))
    })
  })
  return board
}
export type BoardStore = ReturnType<typeof globalBoard>
