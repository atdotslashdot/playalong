// The Hello page's own code.

let count = 0;

document.getElementById('hello').addEventListener('click', () => {
  count += 1;
  document.getElementById('message').textContent = `Hello! (${count})`;
});
