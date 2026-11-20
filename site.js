// The site manifest. Adding a page: create pages/<id>/index.html + main.js and
// add a line here. Removing one: delete its folder and its line.
// path is relative to the site root; menu: false keeps a page out of the menu.

export const site = {title: 'applib'};

export const pages = [
  {id: 'home', title: 'Home', path: './'},
  {id: 'demo-form', title: 'Form demo', path: 'pages/demo-form/', summary: 'Every field type, bound to remembered settings.'},
  {id: 'demo-second', title: 'Transposer', path: 'pages/demo-second/', summary: 'A second page sharing code through shared/.'},
];
