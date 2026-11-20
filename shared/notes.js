// Example of domain code shared by more than one page. Pages that need to be
// aware of each other share modules here rather than through lib/.

export const NOTES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

export const transpose = (note, semitones) =>
  NOTES[(((NOTES.indexOf(note) + semitones) % 12) + 12) % 12];
