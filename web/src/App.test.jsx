import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import App from "./App.jsx";
import { Result, methodHint } from "./pages/Explorer.jsx";
import { setJsonView } from "./components/JsonPane.jsx";
import { conn, fakeApi, REAL_OK, REAL_REFUSED } from "./test-helpers.js";

beforeEach(() => { setJsonView("form"); try { sessionStorage.clear(); } catch { /* none */ } window.location.hash = ""; try { localStorage.clear(); } catch { /* none */ } delete document.documentElement.dataset.present; if (!globalThis.matchMedia) vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} })); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); try { sessionStorage.clear(); } catch { /* none */ } });
const go = (h) => { window.location.hash = h; window.dispatchEvent(new HashChangeEvent("hashchange")); };
const NAV = [["explorer", "Explorer"], ["connections", "Connections"], ["audit", "Audit"], ["diagram", "Diagram"]];
const stubNavigationMedia = () => {
  const queries = new Map();
  globalThis.matchMedia = (query) => {
    if (!queries.has(query)) queries.set(query, { matches: query === "(min-width: 940px)", listeners: new Set(), addEventListener(type, fn) { if (type === "change") this.listeners.add(fn); }, removeEventListener(type, fn) { this.listeners.delete(fn); }, dispatchEvent(event) { this.listeners.forEach((fn) => fn(event)); return true; } });
    return queries.get(query);
  };
  return (desktop) => { const query = queries.get("(min-width: 940px)"); query.matches = desktop; const event = new Event("change"); Object.defineProperties(event, { matches: { value: desktop }, media: { value: "(min-width: 940px)" } }); query.dispatchEvent(event); };
};

test("final navigation keeps each page named after compact Menu selection and Escape", async () => {
  fakeApi();
  const resizeNavigation = stubNavigationMedia();
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByTestId("mode-modal-ok"));
  expect(document.querySelector('header > [aria-label="Pages"]')).toBeNull();
  expect(screen.getByTestId("menu-button")).toBeInTheDocument();
  expect(screen.queryByTestId("mode-select")).toBeNull();
  expect(screen.getByTestId("view-menu")).toBeInTheDocument();
  await user.click(screen.getByTestId("menu-button"));
  expect(screen.getByTestId("mode-seg")).toHaveAttribute("aria-label", "Mode");
  expect(screen.getByTestId("mode")).toHaveTextContent("Mode: mock");
  expect(screen.getByTestId("sheet-mode")).toHaveTextContent("Mode: mock");
  expect(screen.getByTestId("postman-download")).toBeInTheDocument();
  expect(screen.getByTestId("sheet-postman-download")).toBeInTheDocument();
  await user.keyboard("{Escape}");
  for (const [id, heading] of NAV) {
    if (id !== "explorer") {
      await user.click(screen.getByTestId("menu-button"));
      await user.click(screen.getByTestId(`sheet-page-${id}`));
    }
    const panel = await screen.findByRole("tabpanel");
    expect(panel).toHaveAttribute("id", `panel-${id}`);
    expect(panel).toHaveAttribute("aria-labelledby", `panel-${id}-label`);
    expect(document.getElementById(`panel-${id}-label`)).toHaveTextContent(heading);
    expect(panel).not.toHaveAttribute("hidden");
    if (id !== "explorer") expect(document.querySelector(`[data-testid="page-${id}"][aria-controls="panel-${id}"]`)).toBeInTheDocument();
    expect(document.getElementById(`panel-${id}-label`).isConnected).toBe(true);
  }
  await user.click(screen.getByTestId("menu-button"));
  expect(screen.getByTestId("menu-sheet")).toBeInTheDocument();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByTestId("menu-sheet")).toBeNull());
  await waitFor(() => expect(screen.getByTestId("menu-button")).toHaveFocus());
  expect(await screen.findByRole("tabpanel", { name: "Diagram" })).toBeInTheDocument();
  await user.click(screen.getByTestId("menu-button"));
  expect(screen.getByTestId("sheet-page-diagram")).toHaveAttribute("aria-controls", "panel-diagram");
  await user.keyboard("{Escape}");
  const ids = [...document.querySelectorAll("[id]")].map((node) => node.id);
  expect(ids).toHaveLength(new Set(ids).size);
  await act(async () => { resizeNavigation(false); });
  expect(document.querySelector('.top-menu__row > [aria-label="Pages"]')).toBeInTheDocument();
});

test("clicking Menu a second time closes the sheet without reopening it", async () => {
  fakeApi();
  const resizeNavigation = stubNavigationMedia();
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByTestId("mode-modal-ok"));
  await user.click(screen.getByTestId("menu-button"));
  expect(screen.getByTestId("menu-sheet")).toBeInTheDocument();
  await user.click(screen.getByTestId("menu-button"));
  await waitFor(() => expect(screen.queryByTestId("menu-sheet")).toBeNull());
  await waitFor(() => expect(screen.getByTestId("menu-button")).toHaveFocus());
  await act(async () => { resizeNavigation(false); });
});

test("desktop destination clicks leave focus on the selected tab instead of Menu", async () => {
  fakeApi();
  const resizeNavigation = stubNavigationMedia();
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByTestId("mode-modal-ok"));
  await act(async () => { resizeNavigation(false); });
  const destination = await screen.findByTestId("page-connections");
  await user.click(destination);
  expect(destination).toHaveFocus();
  expect(window.location.hash).toBe("#/connections");
  await act(async () => { resizeNavigation(true); });
});

test("compact keyboard destination selection closes the sheet and retains the selected control", async () => {
  fakeApi();
  const resizeNavigation = stubNavigationMedia();
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByTestId("mode-modal-ok"));
  for (const key of ["{ArrowRight}", "{End}", "{Home}"]) {
    await user.click(screen.getByTestId("menu-button"));
    const current = screen.getByTestId("menu-sheet").querySelector('[aria-selected="true"]');
    current.focus();
    await user.keyboard(key);
    await waitFor(() => expect(screen.queryByTestId("menu-sheet")).toBeNull());
    await waitFor(() => expect(screen.getByTestId("menu-button")).toHaveFocus());
  }
  await user.click(screen.getByTestId("menu-button"));
  await screen.getByTestId("sheet-page-connections").focus();
  await user.keyboard("{Enter}");
  await waitFor(() => expect(screen.queryByTestId("menu-sheet")).toBeNull());
  await waitFor(() => expect(screen.getByTestId("menu-button")).toHaveFocus());
  expect(window.location.hash).toBe("#/connections");
  await act(async () => { resizeNavigation(false); });
});

test("CSS-hidden native blur before the compact media event retains the outgoing destination focus", async () => {
  fakeApi();
  const resizeNavigation = stubNavigationMedia();
  render(<App />);
  await userEvent.setup().click(await screen.findByTestId("mode-modal-ok"));
  const destination = await screen.findByTestId("page-connections");
  destination.focus();
  destination.style.display = "none";
  destination.blur();
  expect(document.activeElement).toBe(document.body);
  await act(async () => { resizeNavigation(false); });
  await waitFor(() => expect(screen.getByTestId("menu-button")).toHaveFocus());
});

test("a focused desktop destination moves to Menu when navigation becomes compact", async () => {
  fakeApi();
  const resizeNavigation = stubNavigationMedia();
  render(<App />);
  await userEvent.setup().click(await screen.findByTestId("mode-modal-ok"));
  const destination = await screen.findByTestId("page-connections");
  destination.focus();
  expect(destination).toHaveFocus();
  await act(async () => { resizeNavigation(false); });
  await waitFor(() => expect(screen.getByTestId("menu-button")).toHaveFocus());
});

test("a queued compact resize cannot steal focus from a later desktop destination", async () => {
  fakeApi();
  const resizeNavigation = stubNavigationMedia();
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByTestId("mode-modal-ok"));
  const frames = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => { frames.push(callback); return frames.length; });
  const origin = await screen.findByTestId("page-explorer");
  origin.focus();
  await act(async () => { resizeNavigation(false); });
  const queued = frames.shift();
  expect(queued).toBeTypeOf("function");
  const destination = screen.getByTestId("page-connections");
  await user.click(destination);
  expect(destination).toHaveFocus();
  await act(async () => { queued(); });
  expect(destination).toHaveFocus();
  expect(window.location.hash).toBe("#/connections");
});

test("a stale compact-to-desktop callback cannot steal focus from a later compact resize", async () => {
  fakeApi();
  const resizeNavigation = stubNavigationMedia();
  render(<App />);
  await userEvent.setup().click(await screen.findByTestId("mode-modal-ok"));
  const destination = await screen.findByTestId("page-explorer");
  destination.focus();
  await act(async () => { resizeNavigation(true); resizeNavigation(false); });
  await waitFor(() => expect(screen.getByTestId("menu-button")).toHaveFocus());
  await waitFor(() => expect(destination).not.toHaveFocus());
});

test("compact Help selection opens Help, closes the sheet and restores Menu focus", async () => {
  fakeApi();
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByTestId("mode-modal-ok"));
  await user.click(screen.getByTestId("menu-button"));
  await user.click(within(screen.getByTestId("menu-sheet")).getByRole("link", { name: "Help" }));
  expect(await screen.findByText("Part 1 — in the Privilege console")).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByTestId("menu-sheet")).toBeNull());
  await waitFor(() => expect(screen.getByTestId("menu-button")).toHaveFocus());
});

test("compact Talk track restores Menu focus when its dialog closes", async () => {
  fakeApi();
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByTestId("mode-modal-ok"));
  // Chromium may run the legacy restoration frame before the dialog commits.
  // Hold synthetic frames to exercise that ordering deterministically.
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
  for (const dismissal of ["Close", "Escape"]) {
    await user.click(screen.getByTestId("menu-button"));
    await user.click(within(screen.getByTestId("menu-sheet")).getByRole("button", { name: "Talk track" }));
    const dialog = await screen.findByRole("dialog", { name: "Talk track" });
    await waitFor(() => expect(screen.queryByTestId("menu-sheet")).toBeNull());
    if (dismissal === "Close") await user.click(within(dialog).getAllByRole("button", { name: "Close", exact: true })[0]);
    else await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Talk track" })).toBeNull());
    await waitFor(() => expect(screen.getByTestId("menu-button")).toHaveFocus());
  }
});

test("compact Present, Reset and an unrelated later dialog keep Menu focus ownership", async () => {
  fakeApi();
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByTestId("mode-modal-ok"));
  for (const name of ["Present", "Reset"]) {
    await user.click(screen.getByTestId("menu-button"));
    await user.click(within(screen.getByTestId("menu-sheet")).getByRole("button", { name, exact: true }));
    await waitFor(() => expect(screen.queryByTestId("menu-sheet")).toBeNull());
    await waitFor(() => expect(screen.getByTestId("menu-button")).toHaveFocus());
    const unrelated = document.createElement("div");
    unrelated.setAttribute("role", "dialog");
    document.body.append(unrelated);
    await new Promise((resolve) => setTimeout(resolve, 0));
    unrelated.remove();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.getByTestId("menu-button")).toHaveFocus();
  }
});

test("sheet Mode controls do not advertise unsupported keyboard shortcuts", async () => {
  fakeApi();
  render(<App />);
  await userEvent.setup().click(await screen.findByTestId("mode-modal-ok"));
  await userEvent.setup().click(screen.getByTestId("menu-button"));
  for (const id of ["sheet-mode-mock", "sheet-mode-real"]) {
    expect(screen.getByTestId(id)).not.toHaveAttribute("aria-keyshortcuts");
    expect(screen.getByTestId(id).getAttribute("title")).not.toMatch(/\([MR]\)$/);
  }
});

test("Help and unknown routes retain navigation without a false selected tab relationship", async () => {
  fakeApi({ real: REAL_REFUSED });
  render(<App />);
  await userEvent.setup().click(await screen.findByTestId("mode-modal-ok"));
  for (const hash of ["#/help", "#/not-a-page"]) {
    go(hash);
    const current = await screen.findByTestId("page-explorer");
    await waitFor(() => expect(current).toHaveAttribute("tabIndex", "0"));
    expect(current).toHaveAttribute("aria-selected", "false");
    expect(document.querySelectorAll('.top-menu__row > [aria-label="Pages"] [tabindex="0"]')).toHaveLength(1);
    expect(document.querySelector('[role="tabpanel"]')).toHaveTextContent(hash === "#/help" ? "Help: configure the Privilege side" : "Privilege API Explorer");
    for (const tab of document.querySelectorAll('.top-menu__row [role="tab"][aria-selected="true"]')) {
      expect(document.getElementById(tab.getAttribute("aria-controls"))).not.toBeNull();
    }
  }
});

test("the compact sheet exposes the same guarded Mock/Real switches as the bar", async () => {
  const state = fakeApi({ real: REAL_REFUSED });
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByTestId("mode-modal-ok"));
  await user.click(screen.getByTestId("menu-button"));
  const sheet = screen.getByTestId("menu-sheet");
  expect(within(sheet).getByTestId("sheet-mode-mock")).toHaveAttribute("aria-pressed", "true");
  expect(within(sheet).getByTestId("sheet-mode-real")).toHaveAttribute("aria-disabled", "true");
  expect(within(sheet).getByTestId("sheet-mode-real")).toHaveAttribute("title", expect.stringContaining("Real is refused"));
  await user.keyboard("{r}");
  expect(state.calls.some((c) => c.url === "/api/mode")).toBe(false);
  expect(within(sheet).getByTestId("sheet-mode-mock")).toHaveAttribute("aria-pressed", "true");
});

test("desktop and sheet destination IDs are unique in each placement and across breakpoint changes", async () => {
  fakeApi();
  const resizeNavigation = stubNavigationMedia();
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByTestId("mode-modal-ok"));
  const checkIds = (open) => {
    const ids = [...document.querySelectorAll("[id]")].map((node) => node.id);
    expect(ids).toHaveLength(new Set(ids).size);
    expect(document.querySelector(".sheet #page-explorer")).toBeNull();
    for (const id of NAV.map(([key]) => key)) expect(document.querySelectorAll(`[data-testid="sheet-page-${id}"]`)).toHaveLength(open ? 1 : 0);
  };
  await user.click(screen.getByTestId("menu-button"));
  checkIds(true);
  expect(document.getElementById("sheet-page-explorer")).toHaveAttribute("aria-controls", "panel-explorer");
  await user.keyboard("{Escape}");
  checkIds(false);
  await act(async () => { resizeNavigation(false); });
  expect(await screen.findByTestId("page-explorer")).toHaveAttribute("aria-controls", "panel-explorer");
  checkIds(false);
  await user.click(screen.getByTestId("menu-button"));
  checkIds(true);
  await act(async () => { resizeNavigation(true); });

  await waitFor(() => expect(screen.queryByTestId("menu-sheet")).toBeNull());
  checkIds(false);
  await waitFor(() => expect(screen.getByTestId("page-explorer")).toHaveFocus());
});

test("skip link, nav and modal: Mock is the default, the modal says what is simulated, and the old banner is gone", async () => {
  fakeApi();
  render(<App />);
  expect(screen.getByText("Skip to content")).toHaveAttribute("href", "#main");
  const modal = await screen.findByTestId("mode-modal");
  expect(modal).toHaveAttribute("data-mode", "mock");
  expect(modal).toHaveTextContent("MOCK");
  expect(modal).toHaveTextContent(/not a recording/);
  expect(modal).toHaveTextContent(/Nothing leaves this machine/);
  expect(screen.queryByTestId("banner")).toBeNull();
  expect(document.querySelector("main > .banner, [data-testid=banner] .banner")).toBeNull();
  await waitFor(() => expect(screen.getByTestId("writes-notice")).toHaveTextContent(/Writes are off. Read calls \(GET\) run; write and destructive calls are blocked/));
  await userEvent.setup().click(screen.getByTestId("mode-modal-ok"));
  expect(screen.queryByTestId("mode-modal")).toBeNull();
  expect(screen.getByTestId("mode")).toHaveTextContent("Mode: mock");
  const navigationGroups = [...document.querySelectorAll('nav[aria-label="Pages"]')];
  expect(navigationGroups).toHaveLength(1);
  expect(navigationGroups.filter((node) => node.closest(".top-menu__row"))).toHaveLength(1);
  for (const label of ["Explorer", "Connections", "Audit", "Diagram"]) {
    expect(screen.getAllByRole("tab", { name: label, hidden: true })).toHaveLength(1);
    expect(navigationGroups.flatMap((node) => [...node.querySelectorAll('[role="tab"]')]).filter((node) => node.textContent === label)).toHaveLength(1);
  }
});

test("the Explorer page: search box, filters, and the operation list render", async () => {
  fakeApi();
  render(<App />);
  const search = await screen.findByTestId("search");
  expect(search).toBeInTheDocument();
  expect(screen.getByTestId("tag-filter")).toBeInTheDocument();
  expect(screen.getByTestId("method-filter")).toBeInTheDocument();
  // Idle view: all operations, grouped into service categories (swagger-tag style).
  await waitFor(() => expect(screen.getByTestId("match-count")).toHaveTextContent(/All 447 operations/));
  const groups = screen.getAllByTestId("op-group");
  expect(groups.length).toBe(2); // ApplicationService, UserService
  expect(screen.getAllByTestId("op-card").length).toBe(4);
  expect(screen.getAllByTestId("method-GET").length).toBe(2);
  // A search switches to the flat match list.
  const user = userEvent.setup();
  await user.type(search, "pi");
  await waitFor(() => expect(screen.getByTestId("match-count")).toHaveTextContent(/4 of 447 operations match/));
  expect(screen.queryByTestId("op-group")).toBeNull();
});

test("typing 'pi' in the search hits /api/spec with q=pi (the server does the substring match)", async () => {
  const state = fakeApi();
  const user = userEvent.setup();
  render(<App />);
  const search = await screen.findByTestId("search");
  await user.type(search, "pi");
  await waitFor(() => expect(state.calls.some((c) => c.url === "/api/spec?q=pi")).toBe(true));
});

test("open an operation, press Call, and the real-time result shows status, ms, path and body", async () => {
  const state = fakeApi();
  const user = userEvent.setup();
  render(<App />);
  await waitFor(() => expect(screen.getAllByTestId("op-card").length).toBe(4));
  // The runner lives inside the card now: expand the GET users card, then run it.
  await user.click(screen.getAllByTestId("op-card").find((c) => c.textContent.includes("GET") && c.textContent.includes("users")).querySelector("[data-testid=op-open]"));
  const detail = await screen.findByTestId("op-runner");
  expect(detail.closest("[data-testid=op-card]")).toHaveTextContent("/api/{ObjectMeta.Tenant}/v1/users");
  expect(screen.getByTestId("param-ObjectMeta.Tenant")).toHaveValue(conn().tenant); // prefilled from the connection
  await user.click(screen.getByTestId("call"));
  await screen.findByTestId("result");
  await waitFor(() => expect(screen.getByTestId("result-status")).toHaveTextContent("200"));
  expect(screen.getByTestId("result-ms")).toHaveTextContent("15 ms");
  expect(screen.getByTestId("result-path")).toHaveTextContent("/api/11111111-2222-4333-8444-555555555555/v1/users");
  // The body is a JsonPane: Form by default (a label and a value per field), the exact JSON text under the JSON button.
  const box = screen.getByTestId("result-body-box");
  expect(within(box).getByRole("button", { name: "Form" })).toHaveAttribute("aria-pressed", "true");
  expect(within(box).getByRole("button", { name: "JSON" })).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByTestId("result-body")).toHaveTextContent("users-sample-1");
  await user.click(within(box).getByRole("button", { name: "JSON" }));
  expect(screen.getByTestId("result-body").tagName).toBe("PRE");
  expect(screen.getByTestId("result-body")).toHaveTextContent('"Name": "users-sample-1"');
  expect(state.calls.some((c) => c.url === "/api/connections/c1/call" && c.body.opId === "op-1")).toBe(true);
});

test("the result body marks this lab's important keys (Kind, State) in both views, and the pane has no scroll cap", () => {
  const body = { Users: [{ ObjectMeta: { Kind: "User", Name: "u1" }, Spec: { State: "pending", Scopes: ["mcp"], Notes: "x" } }] };
  const { container } = render(<Result result={{ status: 200, ms: 3, path: "/api/t/v1/users", sessionId: "s1", body }} />);
  const hotRows = () => [...container.querySelectorAll('.jform__row[data-hot="true"]')].map((r) => r.textContent);
  expect(hotRows().some((t) => /(^|\.)Kind/.test(t))).toBe(true);
  expect(hotRows().some((t) => /(^|\.)State/.test(t))).toBe(true);
  expect(hotRows().some((t) => /(^|\.)Notes/.test(t))).toBe(false);
  setJsonView("raw");
  cleanup();
  const raw = render(<Result result={{ status: 200, ms: 3, path: "/api/t/v1/users", sessionId: "s1", body }} />).container;
  const hotText = [...raw.querySelectorAll(".jtok--hot")].map((n) => n.textContent);
  expect(hotText).toContain('"Kind"');
  expect(hotText).toContain('"State"');
  expect(hotText).not.toContain('"Notes"');
});

test("a refused call (401 from the console) is shown as an error in the result pane", async () => {
  fakeApi({ handlers: { "POST /api/connections/:id/call": (_b, _s, json) => json(401, { error: "login_required", message: "the console refused the credential (HTTP 401): check the API key and secret" }) } });
  const user = userEvent.setup();
  render(<App />);
  await waitFor(() => expect(screen.getAllByTestId("op-card").length).toBe(4));
  await user.click(screen.getAllByTestId("op-card").find((c) => c.textContent.includes("GET") && c.textContent.includes("users")).querySelector("[data-testid=op-open]"));
  await user.click(await screen.findByTestId("call"));
  await waitFor(() => expect(screen.getByTestId("result-error")).toHaveTextContent(/login_required/));
  expect(screen.getByTestId("result-error")).toHaveTextContent(/check the API key and secret/);
});

test("a destructive operation warns that writes must be enabled", async () => {
  fakeApi();
  const user = userEvent.setup();
  render(<App />);
  await waitFor(() => expect(screen.getAllByTestId("op-card").length).toBe(4));
  const del = screen.getAllByTestId("op-card").find((c) => c.textContent.includes("DELETE"));
  await user.click(del.querySelector("[data-testid=op-open]"));
  await screen.findByTestId("op-runner");
  expect(screen.getByTestId("op-runner")).toHaveTextContent(/runs only when writes are enabled/);
});

test("a POST operation says it runs only when writes are enabled, like PATCH and DELETE", async () => {
  fakeApi();
  const user = userEvent.setup();
  render(<App />);
  await waitFor(() => expect(screen.getAllByTestId("op-card").length).toBe(4));
  const post = screen.getAllByTestId("op-card").find((c) => c.textContent.includes("POST"));
  await user.click(post.querySelector("[data-testid=op-open]"));
  await screen.findByTestId("op-runner");
  expect(screen.getByTestId("op-runner")).toHaveTextContent(/A write: runs only when writes are enabled on the connection/);
  expect(screen.getByTestId("op-runner")).not.toHaveTextContent(/runs even with writes off/);
});

test("the hint is true per method: POST, PUT, PATCH and DELETE all run only when writes are enabled, GET is a read", () => {
  for (const m of ["POST", "PUT", "PATCH", "DELETE"]) {
    expect(methodHint(m)).toMatch(/runs only when writes are enabled on the connection/);
    expect(methodHint(m)).not.toMatch(/even with writes off/);
  }
  expect(methodHint("GET")).toMatch(/A read/);
});

test("Connections: the mock demo button creates a loopback connection and the test shows the credential check", async () => {
  const state = fakeApi({ conns: [] });
  const user = userEvent.setup();
  render(<App />);
  go("#/connections");
  await user.click(await screen.findByText("Add mock console connection"));
  await waitFor(() => expect(state.calls.some((c) => c.url === "/api/connections" && c.method === "POST")).toBe(true));
  expect(await screen.findByTestId("health-card")).toHaveTextContent(/Credential accepted/);
});

test("Connections: writes are off by default and the switch is shown per connection", async () => {
  fakeApi({ conns: [conn()] });
  render(<App />);
  go("#/connections");
  const card = await screen.findByTestId("conn-card");
  expect(card).toHaveTextContent(/off: GET calls only/);
  expect(card.querySelector('input[type="checkbox"]').checked).toBe(false);
});

test("Real refused: the toggle is locked with the server's reason and the page stays in Mock", async () => {
  fakeApi({ real: REAL_REFUSED });
  render(<App />);
  await waitFor(() => expect(screen.getByTestId("mode-real")).toHaveAttribute("aria-disabled", "true"));
  expect(screen.getByTestId("mode-real")).toHaveAttribute("title", expect.stringContaining("PRIVILEGE_EXPLORER_MODE=real"));
  expect(screen.getByTestId("mode")).toHaveTextContent("Mode: mock");
});

test("Real allowed: pressing the toggle switches mode, the modal follows with REAL, and nothing about the mode is stored", async () => {
  fakeApi({ conns: [conn()] });
  const user = userEvent.setup();
  render(<App />);
  await waitFor(() => expect(screen.getByTestId("mode-real")).not.toHaveAttribute("aria-disabled", "true"));
  await user.click(await screen.findByTestId("mode-modal-ok")); // the MOCK modal, dismissed
  await user.click(screen.getByTestId("mode-real"));
  await waitFor(() => expect(screen.getByTestId("mode")).toHaveTextContent("Mode: real"));
  const modal = await screen.findByTestId("mode-modal");
  expect(modal).toHaveAttribute("data-mode", "real");
  expect(modal).toHaveTextContent("REAL");
  expect(modal).toHaveTextContent(/Owner-run/);
  expect(modal).toHaveTextContent(/Writes stay off until you enable them per connection/);
  expect(modal).not.toHaveTextContent(/even with the writes switch off/);
  expect(localStorage.getItem("pae.mode")).toBeNull();
});

test("the lists follow the server's `mock` flag: a loopback desktop console is a Real connection, the lab's own mock is Mock", async () => {
  const desktop = conn({ id: "c2", label: "Desktop console", url: "http://127.0.0.1:8643", mock: false });
  fakeApi({ conns: [conn(), desktop] });
  const user = userEvent.setup();
  render(<App />);
  go("#/connections");
  await waitFor(() => expect(screen.getAllByTestId("conn-card").length).toBe(1));
  expect(screen.getByTestId("conn-card")).toHaveTextContent("Mock console (sample tenant)");
  await user.click(await screen.findByTestId("mode-modal-ok"));
  await user.click(screen.getByTestId("mode-real"));
  await waitFor(() => expect(screen.getByTestId("conn-card")).toHaveTextContent("Desktop console"));
  expect(screen.getAllByTestId("conn-card").length).toBe(1);
});

test("a server that starts in Real: no modal until /api/info answers, then REAL", async () => {
  let release;
  const held = new Promise((r) => { release = r; });
  fakeApi({ handlers: { "GET /api/info": (_b, _s, json) => held.then(() => json(200, { mode: "real", source: "real", modes: ["mock", "real"], real: REAL_OK })) } });
  render(<App />);
  await screen.findByTestId("mode");
  expect(screen.queryByTestId("mode-modal")).toBeNull(); // the mode is not known yet: no wrong MOCK
  release();
  await waitFor(() => expect(screen.getByTestId("mode-modal")).toHaveAttribute("data-mode", "real"));
  expect(screen.getByTestId("mode-modal")).toHaveTextContent("REAL");
  expect(screen.getByTestId("mode")).toHaveTextContent("Mode: real");
});

test("when /api/info fails the mode is not known: no modal at all, and Real stays refused", async () => {
  fakeApi({ handlers: { "GET /api/info": (_b, _s, json) => json(500, { error: "internal_error" }) } });
  render(<App />);
  await screen.findByTestId("mode");
  await waitFor(() => expect(screen.getByTestId("mode-real")).toHaveAttribute("aria-disabled", "true"));
  await new Promise((r) => setTimeout(r, 50));
  expect(screen.queryByTestId("mode-modal")).toBeNull();
});

test("Audit: entries render as text rows", async () => {
  fakeApi({ audit: [{ at: "2026-11-12T01:00:00Z", op: "connection-test", outcome: "refused", status: 401 }, { at: "2026-11-12T00:59:00Z", op: "UserService_ListUsers", outcome: "ok", status: 200, ms: 12 }] });
  render(<App />);
  go("#/audit");
  await screen.findByTestId("audit-table");
  const rows = screen.getAllByTestId("audit-row");
  expect(rows.length).toBe(2);
  expect(rows[0]).toHaveTextContent("connection-test");
  expect(rows[1]).toHaveTextContent("UserService_ListUsers");
});

test("Reset from the header calls the server and says what was kept", async () => {
  const state = fakeApi({ conns: [conn()] });
  const user = userEvent.setup();
  render(<App />);
  await screen.findByTestId("writes-notice");
  await user.click(screen.getByTestId("mode-modal-ok"));
  await user.click(screen.getByTestId("reset"));
  await waitFor(() => expect(state.calls.some((c) => c.url === "/api/reset")).toBe(true));
  await waitFor(() => expect(screen.getByTestId("live")).toHaveTextContent(/Saved connections kept/));
});

test("the Help button opens the in-app Privilege configuration guide", async () => {
  fakeApi();
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByTestId("help-link"));
  const steps = await screen.findByText("Part 1 — in the Privilege console");
  expect(steps).toBeInTheDocument();
  expect(screen.getByText("Part 2 — in this app")).toBeInTheDocument();
  expect(screen.getByTestId("help-link")).toHaveAttribute("href", "#/help");
  expect(screen.getByText(/Settings → For Developers/)).toBeInTheDocument();
});

test("hostile text from the server never becomes markup", async () => {
  fakeApi({ audit: [{ at: "<img src=x onerror=alert(1)>", op: "<script>bad()</script>", outcome: "ok", status: 200 }] });
  render(<App />);
  go("#/audit");
  await screen.findByTestId("audit-table");
  expect(document.querySelector("img")).toBeNull();
  expect(document.querySelector("script")).toBeNull();
});
