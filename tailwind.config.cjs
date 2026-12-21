module.exports = {
  content: ['./public/index.html', './public/modules.js', './public/js/**/*.js'],
      darkMode: 'class',
      theme: {
        extend: {
          fontFamily: {
            sans: ['Inter', 'system-ui', 'sans-serif'],
            quran: ['Amiri', 'Georgia', 'serif'],
          },
          colors: {
            noor: {
              50: '#f2fbf7',
              100: '#dff5eb',
              200: '#c0ead7',
              300: '#94d9bc',
              400: '#5fc099',
              500: '#38a47b',
              600: '#278562',
              700: '#216b50',
              800: '#1e5542',
              900: '#194637',
              950: '#0d271f',
            },
            gold: {
              400: '#e5b84b',
              500: '#d49f2a',
              600: '#b5801c',
            }
          }
        }
      }
    };
