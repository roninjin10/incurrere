#!/usr/bin/env bun
import { serve } from 'incurrere'
import { timing } from './lib/middleware.ts'
import { routes } from './routes.gen.ts'

serve('deployctl', {
  description: 'Deploy apps and manage domains',
  version: '1.0.0',
  middleware: [timing], // global — runs before every command
  routes,
})
