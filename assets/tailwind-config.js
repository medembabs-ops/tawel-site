tailwind.config = {
  theme: {
    extend: {
      colors: {
        bordeaux: {
          DEFAULT: '#63010F',
          dark: '#43000A',
          light: '#7A0A1A',
        },
        ink: '#1A1315',
        ivory: '#F6F2EC',
        blush: '#CAAAAA',
        gold: '#E99F00',
        emerald: '#0A4A28',
      },
      fontFamily: {
        display: ['"Bodoni Moda"', '"Playfair Display"', 'serif'],
        sans: ['"Jost"', '"Montserrat"', 'sans-serif'],
        body: ['"Inter"', 'sans-serif'],
      },
      letterSpacing: {
        widest2: '0.28em',
      },
      transitionTimingFunction: {
        ink: 'cubic-bezier(0.65, 0, 0.35, 1)',
      },
    },
  },
};
