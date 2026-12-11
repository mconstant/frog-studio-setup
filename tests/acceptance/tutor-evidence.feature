Feature: Review the Studio tutor's two-bar groove assignment
  Scenario: A successful take has replayable browser evidence by default
    Given the optional tutor suite is enabled
    When a learner retries the groove and downloads the persisted review brief
    Then the saved journey has a decodable video, screenshot and trace

  Scenario: An operator disables video for a tutorial run
    Given the optional tutor suite is enabled with video off
    When a learner retries the groove and downloads the persisted review brief
    Then the saved journey has a screenshot and trace and reports video disabled

  Scenario: A stopped suite creates no tutorial recording
    Given the optional tutor suite is disabled
    When the test runner receives a tutorial request
    Then it reports the suite disabled without launching the browser or writing evidence

  Scenario: The private store expires old tutorial media
    Given an old marked tutorial run, a recent run and an unrelated folder
    When the operator prunes tutorial evidence
    Then only the old marked run is removed
