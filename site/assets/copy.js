// Copy buttons on the home page and /mcp. Kept in assets/ because the CSP blocks inline scripts.
document.querySelectorAll("button.copy[data-copy]").forEach((btn) => {
  const label = btn.textContent;
  btn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(btn.dataset.copy);
      btn.textContent = btn.dataset.done || label;
      setTimeout(() => { btn.textContent = label; }, 1600);
    } catch {
      // Clipboard blocked: the text stays selectable in the code block next to the button.
    }
  });
});
