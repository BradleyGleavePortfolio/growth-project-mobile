import DeclaredAgeRange
import ExpoModulesCore

/**
 Apple's age range for this account, only where Apple says that a law applies.
 Nothing runs until the app calls requestAge. What the two numbers mean is decided in src/lib/storeAge.ts.
 */
public final class StoreAgeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("StoreAge")

    AsyncFunction("requestAge") { () async throws -> [String: Int]? in
      guard #available(iOS 26.2, *) else {
        return nil
      }
      return try await self.requestAge()
    }
  }

  /// nil: no law applies, or the person did not share. An end of the range that Apple leaves open is left out.
  @available(iOS 26.2, *)
  @MainActor
  private func requestAge() async throws -> [String: Int]? {
    guard try await AgeRangeService.shared.isEligibleForAgeFeatures else {
      return nil
    }
    guard let page = appContext?.utilities?.currentViewController() else {
      return nil
    }
    let response = try await AgeRangeService.shared.requestAgeRange(ageGates: 16, 18, in: page)
    guard case .sharing(let range) = response else {
      return nil
    }
    var ages: [String: Int] = [:]
    ages["lower"] = range.lowerBound
    ages["upper"] = range.upperBound
    return ages
  }
}
