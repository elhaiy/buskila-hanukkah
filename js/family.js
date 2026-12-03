/* The family's heroes. game.js builds the characters from this list.
   ability: shield | spear | oil | flash      size: small | normal | tall */
window.FAMILY = {
  title: 'גיבורי המכבים — משפחת בוסקילה',
  saveKey: 'buskila_hanukkah_v1',
  heroes: [
    { name: 'איתן', sprite: 'assets/hero-eitan.png', ability: 'shield', size: 'normal', portrait: [190, 196] },
    { name: 'מעוז', sprite: 'assets/hero-maoz.png',  ability: 'spear',  size: 'tall',   portrait: [190, 188] },
    { name: 'רני',  sprite: 'assets/hero-rani.png',  ability: 'oil',    size: 'small',  portrait: [150, 152] },
    { name: 'יתיר', sprite: 'assets/hero-yatir.png', ability: 'flash',  size: 'normal', portrait: [180, 184] },
  ],
};
