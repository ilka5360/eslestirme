# Program ekranini acar (cift tiklayin). Konsol penceresi acilmaz.
# baslat.bat calismazsa bunu kullanin.
import os
import sys

os.chdir(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.getcwd())
import arayuz  # noqa: E402

arayuz.Ekran().mainloop()
