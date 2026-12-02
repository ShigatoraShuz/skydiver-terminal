"""Shared error definitions. Residuals use simulated minus observed."""
from math import log, sqrt


def relative_error(reference, simulated, minimum=1e-9):
    return None if abs(reference) <= minimum else abs(simulated-reference)/abs(reference)*100


def absolute_error(reference, simulated):
    return abs(simulated-reference)


def convergence_order(coarse, fine, ratio=2):
    return log(coarse/fine)/log(ratio) if coarse > 1e-12 and fine > 1e-12 and ratio > 1 else None


def error_metrics(observed, simulated, minimum=1e-9):
    if not observed or len(observed) != len(simulated):
        raise ValueError('Paired nonempty observations are required.')
    residuals = [s-o for s, o in zip(simulated, observed)]
    relative = [relative_error(o, s, minimum) for o, s in zip(observed, simulated)]
    defined = [e for e in relative if e is not None]
    return dict(rmse=sqrt(sum(r*r for r in residuals)/len(residuals)),
                mae=sum(abs(r) for r in residuals)/len(residuals),
                meanSignedError=sum(residuals)/len(residuals),
                meanRelativeError=sum(defined)/len(defined) if defined else None,
                relativeCount=len(defined), relativeMinimum=minimum)
