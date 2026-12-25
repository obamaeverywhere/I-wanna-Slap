/** True for separate graphics cards and Apple M chips. Browsers may blur the name ("GeForce GTX 980, or similar"), which is still enough. */
export const isStrongGpu = (name: string) => /nvidia|geforce|quadro|radeon (rx|pro)|apple m\d/i.test(name)
