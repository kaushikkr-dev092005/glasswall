const button = document.querySelector<HTMLButtonElement>('#open-panel')!;
const error = document.querySelector<HTMLElement>('#launcher-error')!;
let windowId: number | undefined;

function showLauncherError(message: string) {
  error.textContent = message;
  error.hidden = false;
}

void chrome.windows.getCurrent().then((current) => {
  windowId = current.id;
  button.disabled = windowId === undefined;
}, () => showLauncherError('The browser window could not be identified.'));

button.addEventListener('click', () => {
  if (windowId !== undefined) void chrome.sidePanel.open({ windowId })
    .then(() => window.close(), () => showLauncherError('Reopen GlassWall from the toolbar to open the side panel.'));
});
