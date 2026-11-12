/** @type {import('tailwindcss').Config} */
export default {
    content: ['./index.html', './src/**/*.{vue,ts,tsx}'],
    theme: {
        extend: {
            fontFamily: {
                // Poppins — font chính cho toàn bộ ứng dụng
                sans: ['Poppins', 'system-ui', '-apple-system', 'sans-serif'],
                poppins: ['Poppins', 'system-ui', '-apple-system', 'sans-serif'],
            },
            colors: {
                brand: {
                    purple: '#7042f8',
                    orange: '#ff9f43',
                    green: '#28c76f',
                    red: '#ea5455',
                    bg: '#f3f5f9',
                    dark: '#1a1f36',
                    gray: '#7e859b',
                    light: '#fbfbfe',
                },
                primary: {
                    50: '#eff6ff',
                    100: '#dbeafe',
                    200: '#bfdbfe',
                    300: '#93c5fd',
                    400: '#60a5fa',
                    500: '#3b82f6',
                    600: '#2563eb',
                    700: '#1d4ed8',
                    800: '#1e40af',
                    900: '#1e3a8a',
                },
            },
            boxShadow: {
                panel: '0 4px 24px rgba(0, 0, 0, 0.02)',
                floating: '0 8px 32px rgba(112, 66, 248, 0.15)',
            },
        },
    },
    plugins: [require('@tailwindcss/forms'), require('@tailwindcss/typography')],
};
