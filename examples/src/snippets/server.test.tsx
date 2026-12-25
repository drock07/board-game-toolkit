// @vitest-environment jsdom
// The server guide, end to end: two people join over sockets, one starts the
// game, they play, and the server restarts from its save.
import {
  GameTable,
  type SocketLike,
} from "@drock07/board-game-toolkit-engine/table";
import {
  act,
  cleanup,
  fireEvent,
  render,
  within,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { hand, highCard } from "./highCard";
import { OnlineGame, openOnline } from "./OnlineGame";
import { join, persist, reopen, start, type Store, type User } from "./server";

afterEach(cleanup);

/** Two ends of a WebSocket in memory. `sent` is what the server sent. */
function sockets() {
  const end = () => {
    const listeners: [string, (e: { data: unknown }) => void][] = [];
    return {
      send: (_data: string) => {},
      addEventListener: (type: string, l: (e: { data: unknown }) => void) =>
        void listeners.push([type, l]),
      emit: (type: string, data?: string) =>
        listeners.forEach(([t, l]) => t === type && l({ data })),
    };
  };
  const [client, server] = [end(), end()];
  const sent: string[] = [];
  client.send = (d) => queueMicrotask(() => server.emit("message", d));
  server.send = (d) => {
    sent.push(d);
    queueMicrotask(() => client.emit("message", d));
  };
  return {
    client: client as SocketLike,
    server: server as SocketLike,
    sent,
    close: () => [client, server].forEach((s) => s.emit("close")),
  };
}

const ann: User = { id: "u1", name: "Ann" };
const bob: User = { id: "u2", name: "Bob" };

async function open<V, A>(table: GameTable<V, A>, user: User) {
  const pair = sockets();
  const page = render(<OnlineGame screen={openOnline(pair.client)} />);
  expect(page.container.textContent).toBe("Connecting…");
  await act(async () => join(table, pair.server, user));
  return { ...pair, page: within(page.container), unmount: page.unmount };
}

test("join, start, play, and carry on after a restart", async () => {
  const table = new GameTable(highCard, { seed: "s1" });
  const store = { write: vi.fn<Store["write"]>() };
  persist(table, store);

  const a = await open(table, ann);
  expect(start(table, ann)).toBe("This game takes 2 to 4 players");
  const b = await open(table, bob);
  const names = () =>
    a.page.getAllByRole("listitem").map((li) => li.textContent);
  expect(names()).toEqual(["Ann", "Bob"]);
  expect(start(table, bob)).toBe("Only Ann can start");
  await act(async () => void expect(start(table, ann)).toBeUndefined());

  const card = (p: typeof a.page) =>
    p.getByRole<HTMLButtonElement>("button", { name: /^Play / });
  expect([card(a.page).disabled, card(b.page).disabled]).toEqual([false, true]);
  // Nothing sent to Bob mentions a card in Ann's hand
  const [annsCard] = table.state.zones[hand.of("u1").id]!;
  expect(b.sent.join()).not.toContain(`"${annsCard}"`);
  await act(async () => void fireEvent.click(card(a.page)));
  expect(card(b.page).disabled).toBe(false);

  // The server goes down and comes back from the last save
  const reopened = reopen(highCard, store.write.mock.lastCall![0]);
  expect(reopened.state).toEqual(table.state);
  expect(reopened.players.map((p) => p.name)).toEqual(["Ann", "Bob"]);
  const back = await open(reopened, bob);
  expect(card(back.page).disabled).toBe(false);
  // Someone new can only watch
  const cy = await open(reopened, {
    id: "u3",
    name: "Cy",
  });
  cy.page.getByText("Watching");
});
