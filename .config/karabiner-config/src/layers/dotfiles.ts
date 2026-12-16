import { map, simlayer } from 'karabiner.ts'
import { notify } from '../commands.ts'
import { deKey } from '../keys.ts'

const karabinerConfigDir = '~/.config/karabiner-config'

export const dotfilesLayer = simlayer(deKey('d'), 'dotfiles').manipulators([
  map(deKey('e')).to$('dots edit').description('open ~ in Visual Studio Code with git pointed at the yadm repo (dots edit)'),
  // the output is lost, so run `npm run build` in a terminal to see why a build failed
  map(deKey('k'))
    .to$(
      `cd ${karabinerConfigDir} && npm run update && npm run build && ${notify('reloaded karabiner config')} || ${notify('karabiner config build failed')}`,
    )
    .description(
      "update the Karabiner config's npm packages within their version ranges, rebuild karabiner.json, OmniWM's settings.luau and the OmniWM helper, and notify whether it worked",
    ),
])
