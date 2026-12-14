from gully_pipeline.portraits import free_licence, plain


def test_only_free_licences():
    for ok in ["CC BY-SA 4.0", "CC BY 2.0", "CC BY-SA 3.0 de", "CC0", "Public domain", "PDM-owner", "GODL-India", "OGL 3", "GFDL 1.2"]:
        assert free_licence(ok), ok
    for bad in ["CC BY-NC 2.0", "CC BY-ND 3.0", "CC BY-NC-SA 4.0", ""]:
        assert not free_licence(bad), bad


def test_artist_html_to_text():
    assert plain('<a href="//x">Jane&nbsp;Doe</a> <span>(talk)</span>') == "Jane Doe (talk)"
