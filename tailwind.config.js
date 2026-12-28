// Built into pairings.html by build.js
module.exports = Object.assign({
            darkMode: 'class',
            theme: {
                extend: {
                    fontFamily: {
                        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
                        title: ['"Jersey 15"', 'Inter', 'system-ui', 'sans-serif'],
                        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
                    },
                    colors: (() => {
                        const v = n => `rgb(var(--${n}) / <alpha-value>)`;
                        const scale = name => Object.fromEntries([50,100,200,300,400,500,600,700,800,900,950].map(k => [k, v(`${name}-${k}`)]));
                        return {
                            white: v('white'),
                            slate: scale('slate'),
                            blue: scale('blue'),
                            pp: { red: v('pp-red'), redDark: v('pp-red-dark'), blue: v('pp-blue'), blueLight: v('pp-blue-light'), cream: v('pp-cream'), border: v('pp-border') }
                        };
                    })()
                }
            }
        }, { content: ['./src/**/*.{html,js}'] });
