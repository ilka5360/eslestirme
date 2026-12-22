# Cok masa ekranini acar (cift tiklayin): birden fazla telefondaki maci izleme ve Lichess'te yayinlama.
import os
import sys

os.chdir(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.getcwd())
import coklu_masa  # noqa: E402

coklu_masa.main([])
