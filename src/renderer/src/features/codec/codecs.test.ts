import { describe, expect, it } from 'vitest'
import { CODEC_METHODS, getCodecMethodById } from './codecs'

describe('CODEC_METHODS registry', () => {
  it('contains all 29 methods in exact order with complete metadata', () => {
    expect(CODEC_METHODS).toHaveLength(29)
    expect(CODEC_METHODS.map((m) => m.order)).toEqual(
      Array.from({ length: 29 }, (_, idx) => idx + 1)
    )

    const uniqueIds = new Set(CODEC_METHODS.map((m) => m.id))
    expect(uniqueIds.size).toBe(29)

    for (const method of CODEC_METHODS) {
      expect(method.name.trim().length).toBeGreaterThan(0)
      expect(method.description.trim().length).toBeGreaterThan(0)
      expect(method.example.trim().length).toBeGreaterThan(0)
    }
  })

  it('handles empty input gracefully across all 29 codecs', () => {
    for (const method of CODEC_METHODS) {
      expect(method.encode('')).toBe('')
      expect(method.decode('')).toBe('')
    }
  })
})

describe('individual codec encode/decode behavior', () => {
  it('encodes and decodes Ascii, Binary, Hex, and Octal', () => {
    const ascii = getCodecMethodById('ascii')
    expect(ascii.encode('Hi')).toBe('72 105')
    expect(ascii.decode('72 105')).toBe('Hi')
    expect(ascii.decode('72, 105')).toBe('Hi')

    const binary = getCodecMethodById('binary')
    expect(binary.encode('Hi')).toBe('01001000 01101001')
    expect(binary.decode('01001000 01101001')).toBe('Hi')

    const hex = getCodecMethodById('hex')
    expect(hex.encode('Hi')).toBe('48 69')
    expect(hex.decode('48 69')).toBe('Hi')
    expect(hex.decode('4869')).toBe('Hi')

    const octal = getCodecMethodById('octal')
    expect(octal.encode('Hi')).toBe('110 151')
    expect(octal.decode('110 151')).toBe('Hi')
  })

  it('supports multi-byte UTF-8 round-trips for Base32, Base64, Base85, and Hex', () => {
    const sample = '🚀 Café'
    for (const id of ['base32', 'base64', 'base85', 'hex', 'binary', 'octal']) {
      const codec = getCodecMethodById(id)
      expect(codec.decode(codec.encode(sample))).toBe(sample)
    }

    expect(getCodecMethodById('base32').encode('Hello')).toBe('JBSWY3DP')
    expect(getCodecMethodById('base64').encode('Hello')).toBe('SGVsbG8=')
    expect(getCodecMethodById('base85').encode('Hello')).toBe('87cURDZ')
    expect(getCodecMethodById('base85').encode('hello')).toBe('BOu!rDZ')
    expect(getCodecMethodById('base85').encode('\0\0\0\0')).toBe('z')
    expect(getCodecMethodById('base85').decode('<~BOu!rDZ~>')).toBe('hello')
  })

  it('encodes and decodes Reverser, Upper case, Lower Case, Random Case, and Leetspeak', () => {
    const reverser = getCodecMethodById('reverser')
    expect(reverser.encode('Hello')).toBe('olleH')
    expect(reverser.decode('olleH')).toBe('Hello')

    expect(getCodecMethodById('upper-case').encode('hello')).toBe('HELLO')
    expect(getCodecMethodById('upper-case').decode('HELLO')).toBe('hello')
    expect(getCodecMethodById('lower-case').encode('HELLO')).toBe('hello')
    expect(getCodecMethodById('lower-case').decode('hello')).toBe('HELLO')

    const randomCase = getCodecMethodById('random-case')
    expect(randomCase.encode('Hello').toLowerCase()).toBe('hello')
    expect(randomCase.decode('HeLLo')).toBe('hello')

    const leet = getCodecMethodById('leetspeak')
    expect(leet.encode('Hello')).toBe('H3ll0')
    expect(leet.decode('H3ll0')).toBe('Hello')
    expect(leet.decode('|-|3ll0')).toBe('hello')
  })

  it('encodes and decodes Upside down, Superscript, Subscript, and Zalgo levels', () => {
    const upsideDown = getCodecMethodById('upside-down')
    expect(upsideDown.encode('Hello')).toBe('ollǝH')
    expect(upsideDown.decode('ollǝH')).toBe('Hello')
    expect(upsideDown.decode('oןןǝH')).toBe('Hello')

    const sup = getCodecMethodById('superscript')
    expect(sup.encode('123')).toBe('¹²³')
    expect(sup.decode('¹²³')).toBe('123')

    const sub = getCodecMethodById('subscript')
    expect(sub.encode('123')).toBe('₁₂₃')
    expect(sub.decode('₁₂₃')).toBe('123')

    for (const id of ['zalgo-mini', 'zalgo-normal', 'zalgo-big']) {
      const zalgo = getCodecMethodById(id)
      const encoded = zalgo.encode('Hello')
      expect(encoded.length).toBeGreaterThan('Hello'.length)
      expect(zalgo.decode(encoded)).toBe('Hello')
    }
  })

  it('encodes and decodes Morse, Caesar, Atbash, ROT-13, Nato, and Braille', () => {
    const morse = getCodecMethodById('morse')
    expect(morse.encode('SOS')).toBe('... --- ...')
    expect(morse.decode('... --- ...')).toBe('sos')
    expect(morse.decode('··· −−− ···')).toBe('sos')

    const caesar = getCodecMethodById('caesar')
    expect(caesar.encode('ABC', { caesarShift: 3 })).toBe('DEF')
    expect(caesar.decode('DEF', { caesarShift: 3 })).toBe('ABC')
    expect(caesar.encode('xyz', { caesarShift: 5 })).toBe('cde')
    expect(caesar.decode('cde', { caesarShift: 5 })).toBe('xyz')

    const atbash = getCodecMethodById('atbash')
    expect(atbash.encode('ABC')).toBe('ZYX')
    expect(atbash.decode('ZYX')).toBe('ABC')

    const rot13 = getCodecMethodById('rot13')
    expect(rot13.encode('HELLO')).toBe('URYYB')
    expect(rot13.decode('URYYB')).toBe('HELLO')

    const nato = getCodecMethodById('nato')
    expect(nato.encode('SOS')).toBe('Sierra Oscar Sierra')
    expect(nato.decode('Sierra Oscar Sierra')).toBe('SOS')

    const braille = getCodecMethodById('braille')
    expect(braille.encode('hi')).toBe('⠓⠊')
    expect(braille.encode('Hi 12')).toBe('⠠⠓⠊ ⠼⠁⠃')
    expect(braille.decode('⠠⠓⠊ ⠼⠁⠃')).toBe('Hi 12')
  })

  it('encodes and decodes URL, HTML Entity, Unicode, Wingding, and Pig Latin', () => {
    const url = getCodecMethodById('url')
    expect(url.encode('Hello World!')).toBe('Hello%20World%21')
    expect(url.decode('Hello%20World%21')).toBe('Hello World!')
    expect(url.decode('100%')).toBe('100%')

    const html = getCodecMethodById('html-entity')
    expect(html.encode('<Hi>')).toBe('&lt;Hi&gt;')
    expect(html.decode('&lt;Hi&gt; &#65; &#x42;')).toBe('<Hi> A B')

    const unicode = getCodecMethodById('unicode')
    expect(unicode.encode('A')).toBe('U+0041')
    expect(unicode.decode('U+0041 U+0042')).toBe('AB')
    expect(unicode.decode('\\u0041\\u{1F680}')).toBe('A🚀')

    const wingding = getCodecMethodById('wingding')
    const wingEncoded = wingding.encode('ABC')
    expect(wingding.decode(wingEncoded)).toBe('ABC')
    expect(wingding.decode('✌📁🗏')).toBe('ABC')

    const pigLatin = getCodecMethodById('pig-latin')
    expect(pigLatin.encode('Hello')).toBe('Ellohay')
    expect(pigLatin.decode('Ellohay')).toBe('Hello')
    expect(pigLatin.encode('apple')).toBe('appleway')
    expect(pigLatin.decode('appleway')).toBe('apple')
  })
})
