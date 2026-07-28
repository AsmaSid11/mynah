/// <reference types="vite/client" />

import type { MynahApi } from '../../shared/types'

declare global {
  interface Window {
    mynah: MynahApi
  }
}

export {}
