// shared/files.js — handing the viewer a file to save, and reading a file
// they choose. This is how anything gets from the browser to the server:
// download it here, then copy it to the server yourself.

// Save text as a file (the browser asks where, or puts it in Downloads).
export function download(name, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], {type}));
  const link = Object.assign(document.createElement('a'), {href: url, download: name});
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Ask for a file and return its text (or null if none was chosen).
export function chooseFile(accept = '.json,application/json') {
  return new Promise(resolve => {
    const input = Object.assign(document.createElement('input'), {type: 'file', accept});
    input.addEventListener('change', () => (input.files[0] ? input.files[0].text().then(resolve) : resolve(null)));
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}
