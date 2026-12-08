
import { assertEquals } from 'jsr:@std/assert@1'
import { stub } from 'jsr:@std/testing@1/mock'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { signOut } from '../../../src/lib/auth.ts'
import { supabase } from './supabase.ts'

Deno.test('sign-out continues when push token cleanup fails', async () => {
  const storageStub = stub(
    AsyncStorage,
    'getItem',
    () => Promise.reject(new Error('Storage unavailable')),
  )

  const signOutStub = stub(
    supabase.auth,
    'signOut',
    async () => ({ error: null }),
  )

  try {
    const result = await signOut()

    assertEquals(storageStub.calls.length, 1)
    assertEquals(signOutStub.calls.length, 1)
    assertEquals(result.error, null)
  } finally {
    storageStub.restore()
    signOutStub.restore()
    await AsyncStorage.clear()
  }
})

