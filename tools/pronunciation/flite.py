"""CMU Flite US English fallback, used only for words without a listed reading."""
from ctypes import CDLL, RTLD_GLOBAL, c_void_p as ptr, c_char_p as string


def function(lib, symbol, result, *args):
    fn = getattr(lib, symbol)
    fn.argtypes = args
    fn.restype = result
    return fn


# Flite uses the global English phoneset in its CMU lexicon.
flite = CDLL('libflite.so.1', mode=RTLD_GLOBAL)
english = CDLL('libflite_usenglish.so.1', mode=RTLD_GLOBAL)
lexicon = CDLL('libflite_cmulex.so.1', mode=RTLD_GLOBAL)
flite.flite_init()
lex = function(lexicon, 'cmu_lex_init', ptr)()
lookup = function(flite, 'lex_lookup', ptr, ptr, string, string)
first = function(flite, 'val_car', ptr, ptr)
rest = function(flite, 'val_cdr', ptr, ptr)
text = function(flite, 'val_string', string, ptr)
release = function(flite, 'delete_val', None, ptr)


def pronounce(word):
    start = cur = lookup(lex, word.encode('ascii'), None)
    parts = []
    try:
        while cur:
            parts.append(text(first(cur)).decode())
            cur = rest(cur)
    finally:
        if start:
            release(start)
    return tuple(p.upper().replace('AX', 'AH') for p in parts)
