import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
// import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {    // This loads the right file based on the mode (e.g., `.env.production`)
    const env = loadEnv(mode, process.cwd(), '');

    return {
        build: {
            assetsDir: 'assets',  // The folder where static assets will go
            rollupOptions: {
            output: {
                // This ensures assets like images are hashed and placed correctly
                assetFileNames: 'assets/[name].[hash][extname]',
            },
            },
        },
        test: {
            globals: true,
            environment: 'jsdom',
            setupFiles: './src/setupTests.ts',

            coverage: {
                provider: 'v8',
                reporter: ['text', 'html', 'lcov'],
                include: ['src/**/*.{ts,tsx}'],
                exclude: [
                    'src/assets/**',
                    'src/**/*.css',
                    'src/tests/**',
                    'src/**/*.d.ts',
                    'src/types/**',
                    'src/main.tsx',
                    'src/App.tsx',
                    'src/contexts/Providers.tsx',
                    'src/setupTests.ts',
                ],
            },
        },
        server: {
            port: 3000,
            proxy: {
                '/api': {
                    target: env.API_URL ?? 'http://localhost:8080',
                    changeOrigin: true,
                    rewrite: (path) => path.replace(/^\/api/, ''),
                },
            },
            allowedHosts: ['dev.erik-persson.com'],            
    // allowedHosts: env.ALLOWED_HOSTS ? env.ALLOWED_HOSTS.split(',') : undefined,
        },
        resolve: {
            alias: {
                '@': '/src',
            },
        },
        plugins: [
            react(),
        // This is probably not a problem, but removed it to try and fix backend connection issues on chalmers.it
        // VitePWA({
        // registerType: 'autoUpdate',
        // manifest: {
        //         name: 'Gökens Strecklista',
        //         short_name: 'Strecklista',
        //         description: 'Strecklista för Göken och alla hans vänner',
        //         theme_color: '#0e666c',
        //         background_color: '#292929',
        //         lang: 'sv',
        //         dir: 'ltr',

        //         display: 'standalone',
        //         start_url: '/strecklista/',

        //         categories: ['entertainment'],
        //         icons: [
        //         {
        //             src: '/strecklista/icons/icon-192x192.png',
        //             sizes: '192x192',
        //             type: 'image/png'
        //         },
        //         {
        //             src: '/strecklista/icons/icon-512x512.png',
        //             sizes: '512x512',
        //             type: 'image/png'
        //         }
        //         ]
        //     },
        //     workbox: {
        //         globPatterns: ['**/*.{js,css,html,png,svg}'],
        //     }
        // })
        ]
    };
});
