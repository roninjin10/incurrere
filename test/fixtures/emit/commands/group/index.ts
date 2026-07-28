declare function createCommand<const Config>(config: Config): Config

export const Command = createCommand({
  description: 'The group',
  isDefault: true,
})
