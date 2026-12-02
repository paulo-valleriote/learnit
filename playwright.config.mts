import { defineConfig } from '@playwright/test'

// Um app por vez: os testes disputam a trava de instância única.
export default defineConfig({ testDir: 'e2e', workers: 1, forbidOnly: !!process.env.CI })
