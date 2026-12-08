// ⌘ Taste page: the Copy button on the example skill. The brain is brain.js.
(() => {
  const copy = document.getElementById('ct-copy');
  const skill = document.getElementById('ct-skill');
  if (copy && skill) {
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(skill.innerText);
        copy.textContent = 'Copied';
      } catch {
        copy.textContent = 'Select to copy';
      }
      setTimeout(() => { copy.textContent = 'Copy'; }, 1600);
    });
  }
})();
