import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import Link from '@tiptap/extension-link'
import TextAlign from '@tiptap/extension-text-align'
import { TextStyle, FontFamily, FontSize, Color } from '@tiptap/extension-text-style'

export const baseExtensions = () => [
  StarterKit.configure({ link: false, underline: false }),
  Underline,
  Link.configure({ openOnClick: false, protocols: ['http', 'https', 'mailto'] }),
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  TextStyle,
  FontFamily,
  FontSize,
  Color,
]
